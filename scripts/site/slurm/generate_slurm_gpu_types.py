#!/usr/bin/env python3
"""Build the list of GPU types on this Slurm cluster (Drona site setup).

setup.sh runs it when Drona is installed. Run it again after GPU types or partitions change:

    scripts/site/slurm/generate_slurm_gpu_types.py --site-dir <site_dir> --cluster <cluster_name>

It asks Slurm which nodes have which GPU types (GRES, "sinfo -N -o %N|%P|%G|%f") and writes
$DRONA_SITE_DIR/<cluster>/slurm_gpu_types.json (site_dir in config.yml; cluster from
DRONA_CLUSTER, cluster_name in config.yml; or --site-dir / --cluster):

    [ {"value": "h100", "label": "H100 GPU", "vendor": "nvidia", "partitions": ["gpu"]},
      {"value": "pvc", "label": "PVC (Intel Max 1100)", "vendor": "intel", "partitions": ["pvc"],
       "constraints": {"2": "xelink2", "4": "xelink4"}} ]

- value: the GRES type, used in --gres=gpu:<value>:N.
- label: shown in GPU dropdowns. Edit by hand if you like.
- vendor: nvidia, intel, amd, nec (decides e.g. which GPU monitor runs). Unknown types get
  "unknown" and a warning: set it by hand.
- partitions: GPU partitions (most of their nodes have GPUs) with nodes of this type, most such
  nodes first; all partitions with the type if none is a GPU partition. Cluster profiles use the
  first one for --partition.
- constraints: GPU count -> --constraint, found from node features named xelink<N> (Intel GPUs
  that need a link topology for multi-GPU jobs).
- counts (optional, by hand): GPU counts users may request for this type, e.g. [1, 2, 4, 8].

Read by runtime_support/schedulers/slurm/retrievers/drona_slurm_gpu_types.sh (GPU dropdowns)
and by environments. Only partitions the user running this script can see are counted, so run it
as an account that sees the partitions users submit to.

A re-run keeps label, vendor, constraints and counts you edited by hand for types it finds again,
adds new types and drops types Slurm no longer has. The file is replaced in one step. If no GPU
type is found while the old file has some, it is left unchanged (use --no-gpus on a cluster
without GPUs).
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile

# Defaults for known type names: (label, vendor). Unknown names get "<NAME> GPU" and vendor "unknown".
KNOWN = {
    "h200": ("H200 GPU", "nvidia"), "h100": ("H100 GPU", "nvidia"), "a100": ("A100 GPU", "nvidia"),
    "l40s": ("L40S GPU", "nvidia"), "l40": ("L40 GPU", "nvidia"), "a40": ("A40 GPU", "nvidia"),
    "a30": ("A30 GPU", "nvidia"), "a10": ("A10 GPU", "nvidia"), "l4": ("L4 GPU", "nvidia"),
    "v100": ("V100 GPU", "nvidia"), "t4": ("T4 GPU", "nvidia"), "rtx": ("RTX GPU", "nvidia"),
    "pvc": ("PVC (Intel Max 1100)", "intel"), "ve": ("NEC Vector Engine", "nec"),
    "mi300a": ("MI300A GPU", "amd"), "mi250": ("MI250 GPU", "amd"), "mi210": ("MI210 GPU", "amd"),
}
KEPT_KEYS = ("label", "vendor", "constraints", "counts")
XELINK = re.compile(r"^xelink(\d+)$")


def slurm_gpu_types(skip_partitions=()):
    """{type: {"partitions": [names], "links": set of xelink GPU counts}} from sinfo, one line per node and partition."""
    out = subprocess.run(["sinfo", "-h", "-N", "-o", "%N|%P|%G|%f"], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         universal_newlines=True, check=True).stdout
    types = {}
    nodes = {}       # partition -> [total nodes, nodes with a GPU]
    for line in out.splitlines():
        fields = line.split("|")
        if len(fields) != 4:
            continue
        _node, partition, gres, features = fields
        partition = partition.rstrip("*")   # * marks the default partition
        if partition in skip_partitions:
            continue
        count = nodes.setdefault(partition, [0, 0])
        count[0] += 1
        count[1] += "gpu:" in gres
        for item in gres.split(","):
            parts = re.sub(r"\(.*?\)", "", item).split(":")
            if len(parts) >= 3 and parts[0] == "gpu":   # gpu:<type>:<count>; untyped gpu:<count> is skipped
                info = types.setdefault(parts[1].lower(), {"partitions": {}, "links": set()})
                info["partitions"][partition] = info["partitions"].get(partition, 0) + 1
                for feature in features.split(","):
                    m = XELINK.match(feature.strip())
                    if m:
                        info["links"].add(m.group(1))
    for info in types.values():
        found = info["partitions"]
        gpu_parts = [p for p in found if nodes[p][1] * 2 > nodes[p][0]] or list(found)
        info["partitions"] = sorted(gpu_parts, key=lambda p: (-found[p], p))
    return types


def load_existing(path):
    try:
        with open(path) as f:
            return {o["value"]: o for o in json.load(f) if isinstance(o, dict) and o.get("value")}
    except (OSError, ValueError, TypeError, KeyError):
        return {}


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--site-dir", default=os.environ.get("DRONA_SITE_DIR", ""),
                        help="site folder (default: DRONA_SITE_DIR, site_dir in config.yml)")
    parser.add_argument("--cluster", default=os.environ.get("DRONA_CLUSTER", ""),
                        help="cluster name (default: DRONA_CLUSTER, cluster_name in config.yml)")
    parser.add_argument("--exclude", default="", help="comma-separated GPU types to leave out, e.g. ve")
    parser.add_argument("--exclude-partitions", default="",
                        help="comma-separated partitions users can't submit to, e.g. staff")
    parser.add_argument("--no-gpus", action="store_true", help="write an empty list even if the old file has GPUs")
    parser.add_argument("-n", "--dry-run", action="store_true", help="print the result, write nothing")
    args = parser.parse_args()

    cluster = args.cluster.strip().lower()
    if not cluster:
        sys.exit("No cluster name: pass --cluster or set DRONA_CLUSTER")
    if not args.site_dir and not args.dry_run:
        sys.exit("No site folder: pass --site-dir or set DRONA_SITE_DIR (site_dir in config.yml)")

    try:
        types = slurm_gpu_types({x.strip() for x in args.exclude_partitions.split(",") if x.strip()})
    except subprocess.CalledProcessError as e:
        sys.exit("sinfo failed (exit {}): {}".format(e.returncode, (e.stderr or "").strip() or "no error output"))
    except OSError as e:
        sys.exit("sinfo failed: {}".format(e))
    for name in filter(None, (x.strip().lower() for x in args.exclude.split(","))):
        types.pop(name, None)

    outdir = os.path.join(os.path.expanduser(args.site_dir), cluster) if args.site_dir else ""
    target = os.path.join(outdir, "slurm_gpu_types.json") if outdir else "(dry run)"
    existing = load_existing(target) if outdir else {}

    order = list(KNOWN)
    options = []
    for name in sorted(types, key=lambda n: (order.index(n) if n in order else len(order), n)):
        label, vendor = KNOWN.get(name, (name.upper() + " GPU", "unknown"))
        entry = {"value": name, "label": label, "vendor": vendor, "partitions": types[name]["partitions"]}
        if types[name]["links"]:
            entry["constraints"] = {n: "xelink" + n for n in sorted(types[name]["links"], key=int)}
        old = existing.get(name)
        if old:
            entry.update({k: old[k] for k in KEPT_KEYS if k in old})
            print("kept     {:8} {}  ({})".format(name, entry["label"], ", ".join(entry["partitions"])))
        else:
            print("added    {:8} {}  ({})".format(name, entry["label"], ", ".join(entry["partitions"])))
        if entry["vendor"] == "unknown":
            print("warning: vendor of '{}' unknown; set \"vendor\" (e.g. nvidia, intel, amd) in {}".format(name, target), file=sys.stderr)
        options.append(entry)
    for name in sorted(set(existing) - set(types)):
        print("dropped  {:8} (no longer in Slurm, or excluded)".format(name))

    if not options and existing and not args.no_gpus and not args.dry_run:
        sys.exit("No GPU types found; {} left unchanged (use --no-gpus to write an empty list)".format(target))

    text = json.dumps(options, indent=2) + "\n"
    if args.dry_run:
        print(text, end="")
        return

    os.makedirs(outdir, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=outdir, prefix=".slurm_gpu_types.", suffix=".tmp")
    with os.fdopen(fd, "w") as f:
        f.write(text)
    os.chmod(tmp, 0o644)
    os.replace(tmp, target)
    print("Wrote {} GPU types to {}".format(len(options), os.path.normpath(target)))


if __name__ == "__main__":
    main()

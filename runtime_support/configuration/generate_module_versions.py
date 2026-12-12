#!/usr/bin/env python3
"""Build the version list for a module, for an environment's version dropdown (admin task).

Shared by all environments (runtime_support/configuration). Run once on each cluster (on a
node where "module spider" shows what users of that cluster see), and again after the module
is installed or removed there, with the environment's module_versions directory as -o:

    <drona>/runtime_support/configuration/generate_module_versions.py R_tamu -o <env>/module_versions

It asks Lmod (Lmod only: it parses "module spider") for every version of the module and the
modules each one needs loaded first, and writes <outdir>/<cluster>.json (cluster from
--cluster, else $DRONA_CLUSTER) as dynamicSelect options, newest first:

    [ {"value": "GCC/14.3.0 OpenMPI/5.0.8 R_tamu/4.5.2", "label": "R_tamu/4.5.2"}, ... ]

The value is the full "module load" argument, so the environment needs no table of
toolchains. Forms read the file through the shared drona_module_versions.sh retriever,
so users never wait for "module spider". The file is replaced in one step, and only if
at least one version was found.

Nothing here is specific to one environment: any environment that loads one particular
module can use this script and the retriever with its own module name.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile


def lmod(args, timeout):
    """Run "module <args>" in a login shell (module is a shell function); return stdout+stderr."""
    cmd = "module " + " ".join(args)
    # stdout/stderr pipes instead of capture_output/text: runs with the system Python 3.6 of a login node
    result = subprocess.run(["bash", "-lc", cmd], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            universal_newlines=True, timeout=timeout)
    return result.stdout + result.stderr


def versions(name, timeout):
    out = lmod(["-t", "spider", name], timeout)
    found = [line.strip() for line in out.splitlines() if line.strip().startswith(name + "/")]
    return list(dict.fromkeys(found))


def prerequisites(fullname, timeout):
    """Modules to load before fullname: the first line of the "You will need to load" block
    (Lmod lists alternatives one per line), or [] when it can be loaded directly."""
    lines = lmod(["spider", fullname], timeout).splitlines()
    for i, line in enumerate(lines):
        if "You will need to load all module(s)" in line:
            for candidate in lines[i + 1:]:
                if candidate.strip():
                    return candidate.split()
    return []


def version_key(fullname):
    # "R_tamu/4.10.1" sorts after "R_tamu/4.9.2"; non-numeric parts sort as text
    return [(0, int(p), "") if p.isdigit() else (1, 0, p) for p in re.split(r"[./-]", fullname.split("/", 1)[1])]


def clustername():
    """$DRONA_CLUSTER (Drona's config.yml cluster_name), lowercased; "" when not set."""
    return os.environ.get("DRONA_CLUSTER", "").strip().lower()


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("module", help="module name, e.g. R_tamu")
    parser.add_argument("-o", "--outdir", required=True,
                        help="the environment's module_versions directory, e.g. <env>/module_versions")
    parser.add_argument("--cluster", default=None, help="cluster name, as cluster_name in Drona's config.yml (default: $DRONA_CLUSTER)")
    parser.add_argument("--timeout", type=int, default=600, help="seconds allowed per module spider call (default 600)")
    args = parser.parse_args()

    cluster = args.cluster or clustername()
    if not cluster:
        sys.exit("Cannot determine the cluster name; pass --cluster")

    names = sorted(versions(args.module, args.timeout), key=version_key, reverse=True)
    if not names:
        sys.exit(f"No versions of {args.module} found on {cluster}; {args.outdir}/{cluster}.json left unchanged")

    options = []
    for fullname in names:
        options.append({"value": " ".join(prerequisites(fullname, args.timeout) + [fullname]), "label": fullname})
        print(f"{fullname:24} module load {options[-1]['value']}")

    os.makedirs(args.outdir, exist_ok=True)
    target = os.path.join(args.outdir, cluster + ".json")
    fd, tmp = tempfile.mkstemp(dir=args.outdir, prefix="." + cluster + ".", suffix=".tmp")
    with os.fdopen(fd, "w") as f:
        json.dump(options, f, indent=2)
        f.write("\n")
    os.chmod(tmp, 0o644)
    os.replace(tmp, target)
    print(f"Wrote {len(options)} versions to {os.path.normpath(target)}")


if __name__ == "__main__":
    main()

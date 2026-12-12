#!/bin/bash
# GPU dropdown options for this Slurm cluster: $DRONA_SITE_DIR/<cluster>/slurm_gpu_types.json, built
# when Drona is set up (scripts/site/slurm/generate_slurm_gpu_types.py in the Drona installation) and read
# with schedulers/slurm/gpu_types.py. Without a file only the no-GPU option is offered (a dropdown
# with hideWhenSingle then disappears).
#
# Used by forms/drona_slurm_resources.json (drona_gpuDropdown). Values: "none", "any" (ANY_LABEL),
# or a GRES type such as h100, as cluster profiles expect.
#
# retrieverParams (all optional):
#   NONE_LABEL - label of the no-GPU option (default "None (CPU only)")
#   NONE_LAST  - "yes": no-GPU option last instead of first
#   NONE       - "no": no no-GPU option at all (GPU-only codes)
#   ANY_LABEL  - adds an "any" option (any GPU type, whichever is free first) with this label,
#                placed before the GPU types; empty (default): no such option
#   VENDORS    - only these vendors, comma-separated, e.g. "nvidia" or "nvidia,amd"
#   EXCLUDE    - leave out these types, comma-separated, e.g. "h100"
#   COUNTS     - "yes": labels show the queue now, e.g. "H100 GPU · 3 free · 12 jobs waiting"
#                (sinfo + squeue in parallel). Only the part Slurm answers within COUNTS_TIMEOUT
#                seconds (default 1) is shown, so a slow controller only costs the counts.
#
# Uses DRONA_SITE_DIR (site_dir in config.yml) and DRONA_CLUSTER (cluster_name), both set by Drona.

exec python3 - "$(dirname "$(readlink -f "$0")")/../gpu_types.py" <<'EOF'
import importlib.util, json, os, re, signal, subprocess, sys, time

spec = importlib.util.spec_from_file_location("drona_slurm_gpu_types_reader", sys.argv[1])
gpu_types = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gpu_types)

def param(name, default=""):
    return os.environ.get(name, default).strip()

def names(value):
    return {x.strip().lower() for x in value.split(",") if x.strip()}

def yes(name):
    return param(name).lower() in ("yes", "true", "1")

GRES = re.compile(r"gpu:([a-z0-9_]+):(\d+)")

def slurm_counts(timeout):
    """({type: free GPUs}, {type: pending jobs}); a part is None when Slurm didn't answer in time."""
    cmds = {"sinfo": ["sinfo", "-h", "-N", "-O", "NodeHost:40,StateCompact:20,Gres:80,GresUsed:120"],
            "squeue": ["squeue", "-h", "-t", "PD", "-o", "%b"]}
    procs, out = {}, {}
    for key, cmd in cmds.items():
        try:
            procs[key] = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, universal_newlines=True,
                                          start_new_session=True)
        except OSError:
            pass
    deadline = time.time() + timeout
    for key, p in procs.items():
        try:
            text, _ = p.communicate(timeout=max(0.05, deadline - time.time()))
            if p.returncode == 0:
                out[key] = text
        except subprocess.TimeoutExpired:
            try:
                os.killpg(p.pid, signal.SIGKILL)   # the whole group, so no child keeps the pipe open
            except OSError:
                pass
            p.wait()
    free = waiting = None
    if "sinfo" in out:
        # free = total - allocated on idle/mixed nodes (not drained, down, reserved, planned "-"); one line per node
        free = {}
        for line in set(out["sinfo"].lower().splitlines()):
            f = line.split()
            if len(f) < 3 or f[1] not in ("idle", "mix"):
                continue
            total = GRES.search(f[2])
            if not total:
                continue
            used = GRES.search(f[3]) if len(f) > 3 else None
            n = int(total.group(2)) - (int(used.group(2)) if used else 0)
            if n > 0:
                free[total.group(1)] = free.get(total.group(1), 0) + n
    if "squeue" in out:
        # %b is e.g. "gres/gpu:h100:1"; jobs without a type are not counted
        waiting = {}
        for line in out["squeue"].lower().splitlines():
            m = GRES.search(line)
            if m:
                waiting[m.group(1)] = waiting.get(m.group(1), 0) + 1
    return free, waiting

try:
    types = gpu_types.read()
    if not types:
        print("drona_slurm_gpu_types: no slurm_gpu_types.json for this cluster (site_dir in config.yml)", file=sys.stderr)
except (OSError, ValueError, TypeError) as e:
    print("drona_slurm_gpu_types: cannot read {}: {}".format(gpu_types.site_file(), e), file=sys.stderr)
    types = []

vendors, exclude = names(param("VENDORS")), names(param("EXCLUDE"))
types = [t for t in types if str(t["value"]).lower() not in exclude
         and (not vendors or str(t.get("vendor", "")).lower() in vendors)]

free = waiting = None
if types and yes("COUNTS"):
    try:
        timeout = float(param("COUNTS_TIMEOUT") or 1)
    except ValueError:
        timeout = 1.0
    free, waiting = slurm_counts(timeout)

gpus = []
for t in types:
    value = str(t["value"])
    label = t.get("label") or value
    if free is not None:
        label += " · {} free".format(free.get(value.lower(), 0))
    if waiting is not None:
        w = waiting.get(value.lower(), 0)
        label += " · {} job{} waiting".format(w, "" if w == 1 else "s")
    gpus.append({"value": value, "label": label})
if gpus and param("ANY_LABEL"):
    gpus.insert(0, {"value": "any", "label": param("ANY_LABEL")})
if param("NONE").lower() in ("no", "false", "0"):
    print(json.dumps(gpus))
else:
    none = {"value": "none", "label": param("NONE_LABEL") or "None (CPU only)"}
    print(json.dumps(gpus + [none] if yes("NONE_LAST") else [none] + gpus))
EOF

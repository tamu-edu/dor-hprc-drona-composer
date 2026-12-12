#!/bin/bash
# GPU (GRES) availability per node type, from plain sinfo: for a "what can I get now" card.
#
# retrieverParams: none.
#
# Output (JSON):
#   {"types": [{"type": "h100",            GRES type, lowercased ("gpu" when the GRES has no type)
#               "nodes": 6,                nodes with this type that sinfo shows (any state)
#               "gpus_per_node": {"8": 2, "4": 4},   configured GPUs per node -> node count
#               "free": {"8": 1, "2": 1},  free GPUs per node -> node count, on usable nodes with
#                                          free GPUs and free CPUs and memory
#               "stranded": 1},            usable nodes with free GPUs but no free CPUs or memory
#              ...]}
# Types are sorted by name. A node with several GRES types counts once per type.
#
# Usable = state idle or mix, without a suffix: "-" planned (the backfill scheduler holds the
# node for a pending job), "*" not responding, "~" powered off, "#" powering up, "!"/"%"
# powering down, "$" maintenance, "@"/"^" reboot. Down, drained, draining, reserved and
# allocated nodes have nothing free. Same rule as HPRC's gpuavail (checked on ACES, 2026-12-02). sinfo without -a shows only
# the partitions the user may use, so the counts are what this user can get.
# Empty result ({"types": []}) when the cluster has no GRES or sinfo fails.

NODES=$(sinfo -h -N -O "NodeHost:|,Gres:|,GresUsed:|,StateCompact:|,CPUsState:|,AllocMem:|,Memory:|" 2>/dev/null) \
    || { echo '{"types": []}'; exit 0; }
printf '%s\n' "$NODES" | python3 -c '
import json
import re
import sys

# "gpu:h100:7(S:0)", "gpu:pvc:2(IDX:1,3)", "gpu:4" -> (type, count)
GRES = re.compile(r"^(?P<name>[^:(]+)(?::(?P<type>[^:(]+))?:(?P<count>\d+)")


def gres(text):
    """{type: count} for GPU-like GRES of one node; the comma inside IDX:(1,3) is not a separator."""
    out = {}
    for item in re.split(r",(?![^(]*\))", text or ""):
        m = GRES.match(item.strip())
        if not m or m.group("name") != "gpu":
            continue
        kind = (m.group("type") or "gpu").lower()
        out[kind] = out.get(kind, 0) + int(m.group("count"))
    return out


def usable(state):
    return state in ("idle", "mix", "idle+", "mix+")


def to_int(text):
    try:
        return int(re.sub(r"[^0-9]", "", text) or 0)
    except ValueError:
        return 0


seen = set()
types = {}
for line in sys.stdin:
    parts = [p.strip() for p in line.rstrip("\n").split("|")]
    if len(parts) < 7:
        continue
    node, total_gres, used_gres, state, cpus, alloc_mem, memory = parts[:7]
    if node in seen:          # sinfo -N prints a node once per partition
        continue
    seen.add(node)
    total = gres(total_gres)
    if not total:
        continue
    used = gres(used_gres)
    cpu_fields = cpus.split("/")                  # allocated/idle/other/total
    idle_cpus = to_int(cpu_fields[1]) if len(cpu_fields) == 4 else 0
    free_mem = to_int(memory) - to_int(alloc_mem)
    ok = usable(state)
    for kind, count in total.items():
        t = types.setdefault(kind, {"type": kind, "nodes": 0, "gpus_per_node": {}, "free": {}, "stranded": 0})
        t["nodes"] += 1
        t["gpus_per_node"][str(count)] = t["gpus_per_node"].get(str(count), 0) + 1
        free = max(count - used.get(kind, 0), 0)
        if not ok or not free:
            continue
        if idle_cpus <= 0 or free_mem <= 0:
            t["stranded"] += 1
            continue
        t["free"][str(free)] = t["free"].get(str(free), 0) + 1

print(json.dumps({"types": [types[k] for k in sorted(types)]}))
'
